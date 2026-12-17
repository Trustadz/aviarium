export const accountRoles = ['user', 'admin'] as const
export type AccountRole = typeof accountRoles[number]
