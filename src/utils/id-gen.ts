export function generateId(): string {
  return `lr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}
