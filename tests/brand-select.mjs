/** Choose a value from the shared custom BrandSelect by its visible label. */
export async function chooseBrand(page, label, value) {
  const trigger = page.getByRole('combobox', { name: label, exact: true })
  await trigger.click()
  await page.locator(`.brand-select-option[data-value="${String(value)}"]`).click()
}
