export const choices = {
  UNKNOWN: 'Not classified',
  VEGETARIAN: 'Vegetarian',
  NON_VEGETARIAN: 'Non-vegetarian',
};
export function Dietary({
  value = 'UNKNOWN',
}: {
  value?: keyof typeof choices;
}) {
  if (value === 'UNKNOWN')
    return <span className="text-sm text-muted">Diet not specified</span>;
  const veg = value === 'VEGETARIAN';
  return (
    <span
      className={
        'inline-flex items-center gap-1.5 text-sm font-semibold ' +
        (veg ? 'text-green-800' : 'text-red-800')
      }
    >
      <span
        aria-hidden="true"
        className="grid size-4 place-items-center border border-current"
      >
        {veg ? (
          <span className="size-2 rounded-full bg-current" />
        ) : (
          <svg width="10" height="10" viewBox="0 0 10 10">
            <path fill="currentColor" d="M5 0 10 10H0Z" />
          </svg>
        )}
      </span>
      {choices[value]}
    </span>
  );
}
