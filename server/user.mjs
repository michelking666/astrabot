import { randomBytes, scryptSync } from 'node:crypto'
import { resolve } from 'node:path'
import { openStore } from './store.mjs'

const [name, option, ...extra] = process.argv.slice(2)
if (!name || !/^[a-z0-9][a-z0-9_-]{1,47}$/.test(name) || (option && option !== '--admin') || extra.length) {
  console.error('Usage: npm run user:add -- username [--admin]')
  process.exit(2)
}
process.umask(0o077)
const db = openStore(resolve(process.env.ASTRABOT_STATE_DIR || 'data', 'workspace.sqlite'), { provision: true })
try {
  const secret = randomBytes(18).toString('base64url')
  const salt = randomBytes(16).toString('hex')
  db.addAccount(
    name,
    option === '--admin' ? 'admin' : 'member',
    salt,
    scryptSync(secret, salt, 64).toString('hex'),
  )
  console.log('User', name)
  console.log('Password', secret)
} catch (e) {
  console.error(e.status === 409 ? 'User already exists' : 'Account creation failed')
  process.exitCode = 1
} finally {
  db.close()
}
