
export function StarRating({ rating }: { rating: number }) {
  const roundedRating = Math.round(rating * 2) / 2

  return (
    <span
      title="Rating reflects return behavior and respect of due dates."
      className="whitespace-nowrap text-sm"
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <span
          key={star}
          className={star <= roundedRating ? "text-yellow-500" : "text-gray-300"}
        >
          ★
        </span>
      ))}
      <span className="ml-2 text-gray-500">{roundedRating.toFixed(1)}</span>
    </span>
  )
}
