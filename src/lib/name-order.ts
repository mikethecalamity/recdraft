/** A–Z by first or last name, from a full name ("Pat Morgan"): the keys to compare */
export const firstNameKey = (name: string) => name.trim().toLowerCase();
export function lastNameKey(name: string): string {
  const [first = "", ...rest] = name.trim().toLowerCase().split(/\s+/);
  return rest.length ? `${rest.join(" ")} ${first}` : first;
}
/** The league's own A–Z (its sort key is "first last" or "last first") as one of the two */
export const leagueAz = (name: string, sortKey?: string): "first" | "last" =>
  !sortKey || sortKey === firstNameKey(name) ? "first" : "last";
