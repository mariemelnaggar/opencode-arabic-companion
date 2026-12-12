export interface SearchFieldProps {
  value: string
  onChange(value: string): void
  placeholder: string
  label: string
}

export function SearchField({ value, onChange, placeholder, label }: SearchFieldProps) {
  return (
    <div className="search-field">
      <span className="search-icon" aria-hidden="true">
        ⌕
      </span>
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
        dir="auto"
      />
      {value ? (
        <button type="button" className="search-clear" onClick={() => onChange("")} aria-label="مسح البحث">
          ×
        </button>
      ) : null}
    </div>
  )
}
