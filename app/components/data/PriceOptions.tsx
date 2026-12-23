import { MoreInfo } from '~/components/ui/MoreInfo';
import {
  optionDetail,
  optionPrice,
  optionsRange,
  optionsSummary,
  sharedForm,
  sharedFormText,
  type PriceOption,
} from '~/lib/price-options';

/**
 * Every version with its price: entry pages, Compare, and the table's popover.
 * `sku` adds the order codes, for the entry page.
 */
export function PriceOptionList({
  options,
  sku = false,
}: {
  options: PriceOption[];
  sku?: boolean;
}) {
  const shared = sharedForm(options);
  return (
    <div className="price-options">
      <ul className="price-options-list">
        {options.map((option) => {
          const detail = [optionDetail(option, shared), sku ? option.sku : null]
            .filter(Boolean)
            .join(', ');
          return (
            <li key={option.name}>
              <span className="price-options-name">
                {option.url ? (
                  <a href={option.url} target="_blank" rel="noopener noreferrer">
                    {option.name}
                  </a>
                ) : (
                  option.name
                )}
              </span>
              <span className="price-options-price tabular-nums">{optionPrice(option)}</span>
              {detail && <span className="price-options-detail">{detail}</span>}
            </li>
          );
        })}
      </ul>
      {shared && <span className="price-options-form">{sharedFormText(options)}</span>}
    </div>
  );
}

/**
 * The table-cell form: the price range, one tap from the versions behind it.
 * Cards have room to name them underneath.
 */
export function PriceOptionRange({ options }: { options: PriceOption[] }) {
  const range = optionsRange(options);
  if (!range) return <span className="data-table-null">-</span>;
  return (
    <span className="price-range">
      <MoreInfo
        label={range}
        ariaLabel={`${range}: show the ${options.length} versions`}
        className="more-info--price"
      >
        <PriceOptionList options={options} />
      </MoreInfo>
      <span className="price-range-summary">{optionsSummary(options)}</span>
    </span>
  );
}
