import { agentsAnywhereHome } from '../home.js'
import { localRuntimePath, readMachineStateFile } from './local-runtime.js'

export const machineStatePath = localRuntimePath

export interface LocalMachineRegistry {
  readConnectorIds(): Promise<string[]>
}

export function localMachineRegistry(home = agentsAnywhereHome()): LocalMachineRegistry {
  return { readConnectorIds: () => readLocalConnectorIds(home) }
}

export async function readMachineState(home = agentsAnywhereHome()): Promise<Record<string, unknown>> {
  return readMachineStateFile(machineStatePath(home))
}

export async function readLocalConnectorIds(home = agentsAnywhereHome()): Promise<string[]> {
  return readMachineStateFile(machineStatePath(home)).connectorIds
}
