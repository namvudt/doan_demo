import { ChevronDown, Search } from "lucide-react";
import { Button } from "./Button";

type Filter = {
  name: string;
  label: string;
  all: string;
  options: ReadonlyArray<readonly [string, string]>;
  value: string;
};

export function CatalogFilters({
  query,
  placeholder,
  searchLabel = placeholder,
  filters,
  onChange,
}: {
  query: string;
  placeholder: string;
  searchLabel?: string;
  filters: Filter[];
  onChange: (name: string, value: string) => void;
}) {
  return (
    <form
      className="site-filters"
      aria-label="Tìm kiếm và bộ lọc"
      onSubmit={(event) => {
        event.preventDefault();
        onChange("q", query.trim());
      }}
    >
      <div className="site-filter-search">
        <label>
          <Search size={21} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => onChange("q", event.target.value)}
            aria-label={searchLabel}
            placeholder={placeholder}
            maxLength={200}
          />
        </label>
        <Button type="submit">Tìm kiếm</Button>
      </div>
      {filters.map(({ name, label, all, options, value }) => (
        <label className="site-filter-select" key={name}>
          <span>{label}</span>
          <select
            value={value}
            onChange={(event) => onChange(name, event.target.value)}
          >
            <option value="">{all}</option>
            {options.map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
          <ChevronDown size={17} aria-hidden="true" />
        </label>
      ))}
    </form>
  );
}
