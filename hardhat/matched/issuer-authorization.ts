import type { Signer, TypedDataDomain } from "ethers";
import { createServer } from "node:http";
import { once } from "node:events";

export const authorizationTypes = {
  Authorization: [
    { name: "id", type: "bytes32" },
    { name: "holder", type: "address" },
    { name: "label", type: "uint8" },
    { name: "recipient", type: "address" },
    { name: "value", type: "uint128" },
    { name: "policyHash", type: "bytes32" },
    { name: "validUntil", type: "uint64" },
  ],
};

export const acceptanceTypes = {
  Acceptance: [
    { name: "authorizationHash", type: "bytes32" },
    { name: "presentedAt", type: "uint64" },
  ],
};

export type Authorization = {
  id: string;
  holder: string;
  label: number;
  recipient: string;
  value: string;
  policyHash: string;
  validUntil: number;
};

export type Reservation = Omit<Authorization, "label" | "recipient"> & {
  eligible: readonly string[];
  presentationCutoff: number;
};

class AuthorizationError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class IssuerAuthority {
  private readonly prepared = new Map<string, Reservation>();
  private readonly selected = new Set<string>();

  private readonly signer: Signer;
  private readonly domain: TypedDataDomain;

  constructor(signer: Signer, domain: TypedDataDomain) {
    this.signer = signer;
    this.domain = domain;
  }

  register(reservation: Reservation) {
    if (this.prepared.has(reservation.id)) throw new Error("Duplicate reservation");
    this.prepared.set(reservation.id, Object.freeze({
      ...reservation,
      eligible: Object.freeze([...reservation.eligible]),
    }));
  }

  async authorize(id: string, holder: string, label: number) {
    const claim = this.prepared.get(id);
    if (claim === undefined || holder !== claim.holder) {
      throw new AuthorizationError(403, "Unknown reservation or holder");
    }
    if (!Number.isInteger(label) || label < 0 || label >= claim.eligible.length) {
      throw new AuthorizationError(422, "Ineligible recipient label");
    }
    if (claim.presentationCutoff < Math.floor(Date.now() / 1000)) {
      throw new AuthorizationError(410, "Presentation window closed");
    }
    if (this.selected.has(id)) {
      throw new AuthorizationError(409, "Reservation already authorized");
    }
    const authorization = {
      id, holder, label, recipient: claim.eligible[label], value: claim.value,
      policyHash: claim.policyHash, validUntil: claim.validUntil,
    };
    this.selected.add(id);
    return { authorization, issuerSignature: await this.signer.signTypedData(this.domain, authorizationTypes, authorization) };
  }

  async listen() {
    const server = createServer(async (request, response) => {
      const send = (status: number, body: object) =>
        response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
      if (request.method !== "POST" || request.url !== "/authorize") return send(404, {});
      try {
        let body = "";
        for await (const chunk of request) {
          body += chunk;
          if (body.length > 1024) throw new AuthorizationError(413, "Oversize request");
        }
        const { id, holder, label } = JSON.parse(body);
        return send(200, await this.authorize(id, holder, label));
      } catch (error) {
        if (error instanceof AuthorizationError) return send(error.status, { error: error.message });
        if (error instanceof SyntaxError) return send(400, { error: "Malformed request" });
        return send(500, { error: "Authorization failed" });
      }
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("Issuer did not start");
    return { url: `http://127.0.0.1:${address.port}`, close: () => server.close() };
  }
}
