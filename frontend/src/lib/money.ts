const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
});
export function inr(amount: string) {
  const [whole, fraction] = amount.split('.');
  return rupees
    .formatToParts(BigInt(whole))
    .map((part) => (part.type === 'fraction' ? fraction : part.value))
    .join('');
}
