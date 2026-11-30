export function parseStockBulkLine(line: string, stockKind: "profile" | "complete") {
  const [username = "", password = "", profilePin = "", profileName = ""] = line.split("|").map(value => value.trim());
  return {
    username,
    password,
    profilePin,
    profileName: stockKind === "profile" ? profileName : "",
  };
}
