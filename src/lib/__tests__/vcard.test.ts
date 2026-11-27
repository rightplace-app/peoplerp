import { describe, it, expect } from "vitest";
import { parseVcf, toVcf } from "../vcard.js";
import { emptyPerson } from "../../types.js";

const CARD = `BEGIN:VCARD
VERSION:3.0
FN:Jane Doe
ORG:Acme Inc
EMAIL;TYPE=WORK:jane@acme.com
EMAIL:j@alt.co
TEL:+1 555 0100
NOTE:Long note that is
  folded across lines
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Bob
END:VCARD`;

describe("parseVcf", () => {
  it("parses cards with multi-email, org, tel, folded note", () => {
    const cards = parseVcf(CARD);
    expect(cards).toHaveLength(2);
    expect(cards[0]).toEqual({
      name: "Jane Doe",
      emails: ["jane@acme.com", "j@alt.co"],
      phone: "+1 555 0100",
      company: "Acme Inc",
      note: "Long note that is folded across lines",
    });
    expect(cards[1].name).toBe("Bob");
    expect(cards[1].emails).toEqual([]);
  });
});

describe("toVcf", () => {
  it("round-trips through parseVcf", () => {
    const p = {
      ...emptyPerson(),
      id: "1",
      name: "Jane Doe",
      primaryEmail: "jane@acme.com",
      emails: ["j@alt.co"],
      phone: "+1 555 0100",
      company: "Acme",
    };
    const cards = parseVcf(toVcf([p]));
    expect(cards[0].name).toBe("Jane Doe");
    expect(cards[0].emails).toEqual(["jane@acme.com", "j@alt.co"]);
    expect(cards[0].company).toBe("Acme");
  });
});
