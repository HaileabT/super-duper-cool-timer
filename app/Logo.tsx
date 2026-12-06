/** Brand mark: a machined steel dial with a sweeping arc, next to a chrome wordmark. */
export default function Logo() {
  return (
    <span className="logo" role="img" aria-label="htimer">
      <span className="logo-mark" aria-hidden>
        <svg viewBox="0 0 32 32">
          <circle className="lm-track" cx="16" cy="16" r="10.5" />
          <circle className="lm-arc" cx="16" cy="16" r="10.5" transform="rotate(-90 16 16)" />
          <line className="lm-tick" x1="16" y1="3.2" x2="16" y2="5.6" />
          <line className="lm-hand" x1="16" y1="16" x2="16" y2="8.2" />
          <circle className="lm-hub" cx="16" cy="16" r="1.9" />
        </svg>
      </span>
      <span className="logo-word" aria-hidden>htimer</span>
    </span>
  );
}
