param([string]$Run = 'matched-v6-balanced')
$ErrorActionPreference = 'Stop'
if ($Run -notmatch '^[a-z0-9-]+$') { throw 'Invalid evidence directory name' }
$evidence = Join-Path $PSScriptRoot "../../outputs/processed/besu_matched/$Run"
$rows = @(Import-Csv -LiteralPath (Join-Path $evidence 'raw.csv'))
$summary = Get-Content -Raw -LiteralPath (Join-Path $evidence 'summary.json') | ConvertFrom-Json -AsHashtable
$pairs = 2 * ($summary.reps + $summary.warmups)
if ($rows.Count -ne 2 * $pairs -or @($rows.transactionHash | Sort-Object -Unique).Count -ne 2 * $pairs -or
    @($rows | Where-Object transactionHash -notmatch '^0x[0-9a-f]{64}$').Count -ne 0) {
    throw 'Row count or unique transaction count is incorrect'
}
function Quantile([double[]]$numbers, [double]$p) {
    $sorted = @($numbers | Sort-Object)
    $k = ($sorted.Count - 1) * $p
    $i = [math]::Floor($k)
    $j = [math]::Ceiling($k)
    return [double]$sorted[$i] + ($k - $i) * ([double]$sorted[$j] - [double]$sorted[$i])
}
function AssertEqual([double]$actual, [double]$expected) {
    if ([math]::Abs($actual - $expected) -gt 0.000001) { throw "Mismatched statistic: $actual versus $expected" }
}
$measured = @($rows | Where-Object measured -eq 1)
if ($measured.Count -ne 4 * $summary.reps) { throw 'Incorrect measured sample size' }
foreach ($group in $summary.groups) {
    $selected = @($measured | Where-Object rttMs -eq $group.rttMs)
    foreach ($method in 'qcurrency','classical') {
        $subset = @($selected | Where-Object mode -eq $method)
        if ($subset.Count -ne $summary.reps) { throw 'Incorrect arm size' }
        if ($summary.reps % 2 -eq 0 -and @($subset | Where-Object stageTwoOrder -eq 'quantum-first').Count -ne $summary.reps / 2) {
            throw 'Imbalanced workflow order'
        }
        foreach ($metric in $group[$method].Keys) {
            AssertEqual (Quantile $subset.$metric 0.5) $group[$method][$metric].median
            AssertEqual (Quantile $subset.$metric 0.95) $group[$method][$metric].p95
        }
        foreach ($row in $subset) {
            AssertEqual ([double]$row.certificateMs + [double]$row.certificateToReceiptMs) ([double]$row.totalMs)
            if ([double]$row.certificateToReceiptMs -le 0) { throw 'Certificate must precede observed receipt' }
        }
        [pscustomobject]@{
            DelayMs = $group.rttMs
            Method = $method
            Measured = $subset.Count
            CertificateMedianMs = $group[$method].certificateMs.median
            CertificateP95Ms = $group[$method].certificateMs.p95
            CertificateToReceiptMedianMs = $group[$method].certificateToReceiptMs.median
            PresentationToReceiptMedianMs = $group[$method].totalMs.median
            RedemptionGasMedian = $group[$method].redemptionGas.median
        }
    }
    $differences = @($selected | Group-Object pair | ForEach-Object {
        $q = $_.Group | Where-Object mode -eq 'qcurrency'
        $c = $_.Group | Where-Object mode -eq 'classical'
        if ($_.Count -ne 2 -or $q.chosenLabel -ne $c.chosenLabel -or $q.stageTwoOrder -ne $c.stageTwoOrder) {
            throw 'Mismatched paired recipient or workload'
        }
        [double]$q.certificateMs - [double]$c.certificateMs
    })
    AssertEqual (Quantile $differences 0.5) $group.pairedCertificateDifference.medianMs
}
if ($summary.reserve.Values -contains $false -or $summary.verificationChecks.Values -contains $false) {
    throw 'A functional check failed'
}
Write-Host "Validated $($rows.Count) unique recorded transaction hashes, $($measured.Count / 2) measured pairs, timing identities, summary statistics, and recorded invariant checks."
