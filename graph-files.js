const extension = "shclogic";
const extensions = [extension, "oblogic"];
const isGraph = file => extensions.includes(file?.extension);
const graphName = name => name.replace(/\.(?:shclogic|oblogic)$/i, "");
module.exports = {extension,extensions,isGraph,graphName};
