// Aquarium Dashboard (AGENTS_TO_DO.md 2026-09-29) - replaces the core
// Dashboard placeholder through dashboardRegistry (nexus-edge AGENTS.md
// section 85). Loaded by the core's `plugins/*/ui/register.js` glob.
import { dashboardRegistry } from 'src/dashboardRegistry'
import AquariumDashboard from './AquariumDashboard'

dashboardRegistry.register(AquariumDashboard)
