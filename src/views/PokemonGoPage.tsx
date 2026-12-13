import { useRef, useState } from 'react';
import { Backpack, CalendarRange } from 'lucide-react';
import { PageHeader } from '@/src/components/common/PageHeader';
import { PokemonGoTimeline } from '@/src/components/pokemon-go/PokemonGoTimeline';
import { POKEMON_GO_ITEM_GROUPS, POKEMON_GO_ITEMS_SOURCE } from '@/src/data/pokemonGoItems';
import { POKEMON_GO_BAG_RULES_SOURCE, POKEMON_GO_NO_SPACE_ITEMS } from '@/src/data/pokemonGoBagRules';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { calculatePokemonGoBagSummary, DEFAULT_POKEMON_GO_BAG, formatPokemonGoBag, normalizePokemonGoBag, POKEMON_GO_BAG_KEY } from '@/src/state/pokemonGoBag';
import './pokemonGo.css';

export type PokemonGoPageTab = 'bag' | 'rotations';

interface PokemonGoPageProps {
  activeTab?: PokemonGoPageTab;
  onTabChange?: (tab: PokemonGoPageTab) => void;
}

const countFormatter = new Intl.NumberFormat('en-MY');
const noSpaceNames = POKEMON_GO_ITEM_GROUPS.flatMap(group => group.items.map(([id, name]) => ({ id, name })))
  .filter(({ id }) => (POKEMON_GO_NO_SPACE_ITEMS as readonly string[]).includes(id))
  .map(({ name }) => name).join(', ');

export function PokemonGoPage({ activeTab, onTabChange }: PokemonGoPageProps = {}) {
  const [localTab, setLocalTab] = useState<PokemonGoPageTab>(activeTab ?? 'rotations');
  const currentTab = activeTab ?? localTab;
  const switchTab = (next: PokemonGoPageTab) => {
    setLocalTab(next);
    onTabChange?.(next);
  };

  const [bag, setBag] = useLocalStorage(POKEMON_GO_BAG_KEY, DEFAULT_POKEMON_GO_BAG, normalizePokemonGoBag);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [manualCopy, setManualCopy] = useState(false);
  const [copying, setCopying] = useState(false);
  const manualText = useRef<HTMLTextAreaElement>(null);
  const text = formatPokemonGoBag(bag);
  const copied = copiedText === text;
  const summary = calculatePokemonGoBagSummary(bag);

  const copyList = async () => {
    setCopying(true);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(text);
      setManualCopy(false);
    } catch {
      setManualCopy(true);
      // Wait for the fallback to render, then select the complete list for manual copying.
      window.requestAnimationFrame(() => {
        manualText.current?.focus();
        manualText.current?.select();
      });
    } finally {
      setCopying(false);
    }
  };

  const copyButton = <button type="button" className="backup-button backup-button-primary pokemon-copy-button"
    onClick={() => void copyList()} disabled={copying}>
    {copying ? 'Copying…' : copied ? 'Copied!' : 'Copy entire list'}
  </button>;

  return (
    <div className="page-shell pokemon-go-page">
      <PageHeader
        eyebrow={currentTab === 'rotations' ? 'Live schedule' : 'Pokémon GO'}
        title={currentTab === 'rotations' ? 'Pokémon GO' : 'Item bag'}
        accent="green"
        description={currentTab === 'rotations'
          ? '5-Star Raids, Mega Raids, and Max Spots at a glance.'
          : 'Set your bag size, then enter quantities and copy the list to share.'}
        control={
          <nav className="pokemon-section-tabs" aria-label="Pokémon GO views">
            <button
              type="button"
              aria-current={currentTab === 'rotations' ? 'page' : undefined}
              onClick={() => switchTab('rotations')}
            >
              <CalendarRange size={15} aria-hidden="true" />
              <span>Raids &amp; Max</span>
            </button>
            <button
              type="button"
              aria-current={currentTab === 'bag' ? 'page' : undefined}
              onClick={() => switchTab('bag')}
            >
              <Backpack size={15} aria-hidden="true" />
              <span>Item bag</span>
            </button>
          </nav>
        }
      />
      {currentTab === 'rotations' ? <PokemonGoTimeline /> : <>
      <section className="pokemon-bag-setup" aria-label="Bag summary">
        <div className="input-group pokemon-bag-size">
        <label className="input-label" htmlFor="pokemon-bag-size">Bag size</label>
        <span className="input-control">
          <input id="pokemon-bag-size" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={16}
            placeholder="e.g. 2000" value={bag.capacity ?? ''} aria-describedby="pokemon-bag-size-hint"
            onChange={event => {
              const value = event.currentTarget.value;
              if (!/^\d*$/.test(value) || !Number.isSafeInteger(Number(value)) || (value !== '' && Number(value) < 1)) return;
              setCopiedText(null);
              void setBag(current => {
                const next = { ...current };
                if (value === '') delete next.capacity;
                else next.capacity = Number(value);
                return next;
              });
            }} />
          <span className="input-affix input-suffix">items</span>
        </span>
        <span className="pokemon-bag-size-hint" id="pokemon-bag-size-hint">Your maximum item capacity.</span>
        </div>
        <dl className="pokemon-bag-metrics">
          <div>
            <dt>Total items</dt>
            <dd><output aria-label="Total items">{countFormatter.format(summary.totalItems)}</output></dd>
            <p>All quantities entered</p>
          </div>
          <div>
            <dt>Bag space left</dt>
            <dd><output aria-label="Bag space left">{summary.spaceLeft === null ? '—' : countFormatter.format(summary.spaceLeft)}</output></dd>
            <p className={summary.overCapacity > 0n ? 'pokemon-bag-over-capacity' : undefined}>
              {summary.spaceLeft === null ? 'Enter your bag size'
                : summary.overCapacity > 0n ? `${countFormatter.format(summary.overCapacity)} over capacity`
                  : summary.spaceLeft === 0n ? 'Bag full'
                    : `${countFormatter.format(summary.usedSpace)} of ${countFormatter.format(bag.capacity!)} spaces used`}
            </p>
          </div>
        </dl>
      </section>
      <details className="pokemon-bag-counting-rules">
        <summary>How bag space is counted</summary>
        <p>Total items includes everything entered. These items do not use bag space: {noSpaceNames}.</p>
        <p>All other listed items use one space each. Blank quantities count as 0. <a href={POKEMON_GO_BAG_RULES_SOURCE} target="_blank" rel="noreferrer">Item rules source ↗</a></p>
      </details>
      <div className="pokemon-bag-toolbar">
        <p>Item <span>Quantity</span></p>
        {copyButton}
      </div>
      <p className="pokemon-copy-status" role="status" aria-live="polite">
        {copied ? 'Entire list copied. Ready to paste and share.' : 'Copies every item, including quantities of 0.'}
      </p>
      {manualCopy ? <div className="pokemon-manual-copy">
        <label htmlFor="pokemon-bag-text">Automatic copying is unavailable. Copy the selected text below.</label>
        <textarea ref={manualText} id="pokemon-bag-text" readOnly value={text} rows={8}
          onFocus={event => event.currentTarget.select()} />
      </div> : null}
      <div className="pokemon-bag-list">
        {POKEMON_GO_ITEM_GROUPS.map(group => <section key={group.id} className="pokemon-bag-group" aria-labelledby={`pokemon-group-${group.id}`}>
          <h2 id={`pokemon-group-${group.id}`}>{group.name}</h2>
          {group.id === 'incubators' ? <p className="pokemon-bag-group-note">
            Count every incubator, including those holding eggs and your unlimited one. Check Pokémon → Eggs → the incubator button.
          </p> : null}
          <div className="pokemon-bag-rows">
            {group.items.map(([id, name]) => <label className="pokemon-bag-row" key={id}>
              <span className="pokemon-bag-item">
                <img className="pokemon-item-icon" src={`/pokemon-go/items/${id}.png`} alt="" width={32} height={32} decoding="async" />
                <span>{name}</span>
              </span>
              <span className="input-control">
                <input type="text" inputMode="numeric" pattern="[0-9]*" maxLength={16}
                  aria-label={`${name} quantity`} placeholder="0" value={bag[id] || ''}
                  onChange={event => {
                    const value = event.currentTarget.value;
                    if (!/^\d*$/.test(value) || !Number.isSafeInteger(Number(value))) return;
                    setCopiedText(null);
                    void setBag(current => ({ ...current, [id]: Number(value) }));
                  }} />
              </span>
            </label>)}
          </div>
        </section>)}
      </div>
      <footer className="pokemon-bag-footer">
        <a href={POKEMON_GO_ITEMS_SOURCE} target="_blank" rel="noreferrer">Item reference: Pokémon GO Wiki ↗</a>
        {copyButton}
      </footer>
      </>}
    </div>
  );
}
