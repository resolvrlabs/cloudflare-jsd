#!/usr/bin/env node

const { main } = require("../cli/jsd.js");

process.exit(main({ argv: process.argv.slice(2) }));
