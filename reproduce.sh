#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -d node_modules/solc ]; then
  npm install solc@0.8.24 --no-audit --no-fund
fi

node <<'NODE'
const solc = require('solc');
const fs = require('fs');

const source = fs.readFileSync('contracts/DustDoor.sol', 'utf8');
const input = {
  language: 'Solidity',
  sources: { 'DustDoor.sol': { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'shanghai',
    outputSelection: { 'DustDoor.sol': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } }
  }
};

const output = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = (output.errors || []).filter((e) => e.severity === 'error');
if (errors.length) {
  console.error(errors.map((e) => e.formattedMessage).join('\n'));
  process.exit(1);
}

const contract = output.contracts['DustDoor.sol'].DustDoor;
const strip = (h) => h.toLowerCase().replace(/^0x/, '');
const creationHex = strip(contract.evm.bytecode.object);
const runtimeHex = strip(contract.evm.deployedBytecode.object);
const deployedHex = fs.readFileSync('out/DustDoor.runtime.bin', 'utf8').trim().toLowerCase().replace(/^0x/, '');

console.log('creation bytes', creationHex.length / 2);
console.log('runtime bytes', runtimeHex.length / 2);
console.log('creation keccak not printed here; compare runtime hex below');

if (runtimeHex === deployedHex) {
  console.log('runtime MATCH deployed bytecode');
} else {
  console.log('runtime DIFFERS from out/DustDoor.runtime.bin');
  process.exit(2);
}
NODE
