import { checkCatalog } from '../../agent-package-support.mjs'
import { loadTemplates } from '../kit.mjs'

checkCatalog(import.meta.dirname, loadTemplates(), 14)
