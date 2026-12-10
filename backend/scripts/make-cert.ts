/**
 * Creates a private certificate authority and a server certificate for this computer, so a phone on the same network
 * may use its camera. The authority's key is thrown away after signing: it can never sign anything else.
 */
import { X509Certificate } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import { chmod, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import forge from 'node-forge'
import { loadEnv } from '../src/config/env.js'

const { pki } = forge
const newKeys = promisify(pki.rsa.generateKeyPair.bind(pki.rsa)) as (o: { bits: number }) => Promise<forge.pki.rsa.KeyPair>
const addresses = Object.values(os.networkInterfaces()).flatMap((l) => l ?? []).filter((a) => a.family === 'IPv4').map((a) => a.address)
const names = ['localhost', os.hostname().toLowerCase(), `${os.hostname().toLowerCase()}.local`]

/** UTF-8, because the default string type does not allow every character a computer name can have. Chrome refuses such a certificate. */
const commonName = (value: string): object => ({ name: 'commonName', value, valueTagClass: forge.asn1.Type.UTF8 })

function certificate(subject: string, issuer: string, key: forge.pki.PublicKey, signer: forge.pki.PrivateKey, days: number, extensions: object[]): string {
  const c = pki.createCertificate()
  c.publicKey = key
  c.serialNumber = `01${forge.util.bytesToHex(forge.random.getBytesSync(15))}` // a leading 00 is refused by strict parsers
  c.validity.notBefore = new Date(Date.now() - 86_400_000)
  c.validity.notAfter = new Date(Date.now() + days * 86_400_000)
  c.setSubject([commonName(subject)])
  c.setIssuer([commonName(issuer)])
  c.setExtensions(extensions)
  c.sign(signer as forge.pki.rsa.PrivateKey, forge.md.sha256.create())
  return pki.certificateToPem(c)
}

const dir = loadEnv().CERT_DIR
const authority = `SIGHTLINE local authority, ${os.hostname().replaceAll('_', '-')}`
const current = path.join(dir, 'server.crt')
if (existsSync(current) && !process.argv.includes('--force')) {
  const c = new X509Certificate(readFileSync(current))
  if (c.issuer.replaceAll(String.fromCharCode(92), '') === `CN=${authority}` && addresses.every((a) => c.checkIP(a)) && Date.parse(c.validTo) > Date.now() + 7 * 86_400_000) {
    console.log('The certificate still matches this computer.')
    process.exit(0)
  }
}
await mkdir(dir, { recursive: true })
const ca = await newKeys({ bits: 2048 }), server = await newKeys({ bits: 2048 })
const root = certificate(authority, authority, ca.publicKey, ca.privateKey, 396, [
  { name: 'basicConstraints', cA: true, pathLenConstraint: 0, critical: true }, { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true }, { name: 'subjectKeyIdentifier' },
])
const leaf = certificate('SIGHTLINE', authority, server.publicKey, ca.privateKey, 396, [
  { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true }, { name: 'extKeyUsage', serverAuth: true },
  { name: 'subjectAltName', altNames: [...names.map((value) => ({ type: 2, value })), ...addresses.map((ip) => ({ type: 7, ip }))] },
])
await writeFile(path.join(dir, 'server.key'), pki.privateKeyToPem(server.privateKey), { mode: 0o600 })
await chmod(path.join(dir, 'server.key'), 0o600)
await writeFile(path.join(dir, 'server.crt'), leaf + root)
await writeFile(path.join(dir, 'sightline-ca.crt'), root)
console.log(`Certificate written to ${dir}\nValid for: ${[...names, ...addresses].join(', ')}`)
console.log('Install sightline-ca.crt on the phone to remove the browser warning. Run this again when the address of this computer changes.')
