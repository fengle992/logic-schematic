if (
  typeof process !== "undefined" &&
  process.argv?.[2] === "--logic-schematic-mcp" &&
  require.main === module
) {
  require("./mcp-stdio");
} else {
  module.exports = require("./src");
}
