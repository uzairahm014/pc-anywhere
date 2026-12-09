import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fingerprintSource, installFingerprint, machineGuid } from '../dist/identity.js'

test('the install fingerprint is stable, opaque and 24 hex characters', () => {
  const first = fingerprintSource('11111111-2222-3333-4444-555555555555')
  assert.match(first, /^[0-9a-f]{24}$/)
  assert.equal(first, fingerprintSource('11111111-2222-3333-4444-555555555555'))
  assert.notEqual(first, fingerprintSource('99999999-8888-7777-6666-555555555555'))
  assert.ok(!first.includes('1111'))
})

test('a reinstall keeps the same fingerprint on this PC', () => {
  // A reinstall writes a new config install id. When the machine id can be read, both
  // ids must still map to one fingerprint, so the counter moves once.
  const a = installFingerprint('install-a')
  const b = installFingerprint('install-b')
  assert.match(a, /^[0-9a-f]{24}$/)
  if (machineGuid()) assert.equal(a, b)
  else assert.notEqual(a, b)
})
