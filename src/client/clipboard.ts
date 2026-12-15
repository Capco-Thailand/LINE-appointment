export function selectCopyText(field: HTMLInputElement | HTMLTextAreaElement | null) {
  field?.focus();
  field?.select();
}
