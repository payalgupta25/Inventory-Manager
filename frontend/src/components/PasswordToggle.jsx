function PasswordToggle({ visible, onClick }) {
  return (
    <button
      className="password-toggle"
      type="button"
      onClick={onClick}
      aria-label={visible ? 'Hide password' : 'Show password'}
      aria-pressed={visible}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M2.5 12s3.3-6 9.5-6 9.5 6 9.5 6-3.3 6-9.5 6-9.5-6-9.5-6Z" />
        <circle cx="12" cy="12" r="2.5" />
        {!visible && <path d="M4 4 20 20" />}
      </svg>
    </button>
  )
}

export default PasswordToggle
