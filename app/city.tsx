import { useId, useRef, useState } from "react";
import { Check, MapPin, Search } from "lucide-react";
import { airports, matchCities } from "./travel";

export function City({ name, value, onChange, invalid, explore }: {
  name: string; value: string; onChange: (city: string) => void; invalid?: boolean; explore?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string>();
  const [index, setIndex] = useState(0);
  const open = draft !== undefined;
  const options = matchCities(draft ?? "");
  const active = options[index];
  const label = value && value + " (" + airports[value] + ")";
  function start() {
    if (open) return;
    setDraft("");
    setIndex(Math.max(0, options.indexOf(value)));
  }
  function choose(city: string) {
    setDraft(undefined);
    onChange(city);
  }
  return <div className={explore ? "city picker" : "city field"}>
    {explore ? <Search/> : <MapPin/>}
    <label htmlFor={id} className={explore ? "srOnly" : ""}>{name}</label>
    <input id={id} ref={input} role="combobox" autoComplete="off" aria-autocomplete="list"
      aria-expanded={open} aria-controls={open ? id + "-list" : undefined}
      aria-activedescendant={open && active ? id + active : undefined}
      aria-invalid={invalid} aria-describedby={invalid ? "search-error" : undefined}
      placeholder={label || name} value={draft ?? label}
      onFocus={start} onClick={start} onBlur={() => setDraft(undefined)}
      onChange={e => { setDraft(e.target.value); setIndex(0); }}
      onKeyDown={e => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          setDraft(undefined);
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          if (!options.length) return;
          const current = open ? index : options.indexOf(value);
          setDraft(draft ?? "");
          setIndex((current + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
        } else if (e.key === "Enter" && open) {
          e.preventDefault();
          if (active) choose(active);
        }
      }}/>
    {explore && <button className="cta" type="button" onMouseDown={e => e.preventDefault()}
      onClick={() => {
        if (draft && active) choose(active);
        else if (!draft && value) choose(value);
        else input.current?.focus();
      }}>Explore</button>}
    <span className="srOnly" role="status">{open && options.length + " cities found"}</span>
    {open && <div className="cityOptions" id={id + "-list"} role="listbox" aria-label={name}
      onMouseDown={e => e.preventDefault()}>
      {!options.length && <p>No matches. Clear the field to see all cities.</p>}
      {options.map(city => <div key={city} id={id + city} role="option" aria-selected={city === value}
        ref={city === active ? el => el?.scrollIntoView({ block: "nearest" }) : undefined}
        className={city === active ? "active" : ""} onClick={() => choose(city)}>
        <b>{airports[city]}</b>{city}{city === value && <Check/>}
      </div>)}
    </div>}
  </div>;
}
