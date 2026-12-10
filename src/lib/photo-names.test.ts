import { describe, expect, it } from "vitest";
import { guessPlayer, nameFromFile } from "./photo-names";

const players = [
  { slug: "caitlin-drewes", first_name: "Caitlin", last_name: "Drewes" },
  { slug: "michael-smith", first_name: "Michael", last_name: "Smith" },
  { slug: "tyler-holl", first_name: "Tyler", last_name: "Holl" },
  { slug: "tyler-jones", first_name: "Tyler", last_name: "Jones" },
  { slug: "ann-lee", first_name: "Ann", last_name: "Lee" },
];
const guess = (f: string) => guessPlayer(f, players)?.slug;

describe("photo file names", () => {
  it("cleans up file names", () => {
    expect(nameFromFile("photos/caitlin_drewes (2).JPG")).toBe("caitlin drewes");
    expect(nameFromFile("CaitlinDrewes.png")).toBe("Caitlin Drewes");
  });
  it("matches first last, last first and nicknames", () => {
    expect(guess("Caitlin Drewes.jpg")).toBe("caitlin-drewes");
    expect(guess("drewes_caitlin.jpeg")).toBe("caitlin-drewes");
    expect(guess("Smith, Mike.jpg")).toBe("michael-smith");
    expect(guess("mike-smith.heic")).toBe("michael-smith");
    expect(guess("ann.jpg")).toBe("ann-lee");
  });
  it("doesn't guess when it isn't clear", () => {
    expect(guess("tyler.jpg")).toBeUndefined();
    expect(guess("IMG_2041.jpg")).toBeUndefined();
  });
});
