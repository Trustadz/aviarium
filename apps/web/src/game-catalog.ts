/** Environment filtering for the generated game catalog. */
export function availableGameList<T extends { testOnly?: boolean }>(games: readonly T[], testEnvironment: boolean): readonly T[] {
  return testEnvironment ? games : games.filter(game => !game.testOnly)
}
