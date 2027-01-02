import { Fragment } from "react";

import { CONTACT_EMAIL, CONTACT_PHONE, formatPkr, PRODUCT_LINES } from "@/lib/catalog";
import { getCatalog } from "@/lib/catalogStore";

/**
 * HAFIZ NUTS - fragments shared by the policy pages.
 *
 * Contact details and the price lists recur across several documents. Reading
 * them from the live catalog here means a new product, a price change, or a
 * new phone number reaches every policy at once instead of leaving one page
 * quoting stale figures.
 */

/** Phone and email as a bullet list, the way every document closes. */
export function ContactList() {
  return (
    <ul>
      <li>
        Phone/WhatsApp: <a href={`tel:${CONTACT_PHONE}`}>{CONTACT_PHONE}</a>
      </li>
      <li>
        Email: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </li>
    </ul>
  );
}

/** Business name, location, and contact details - the closing "Contact" block. */
export function ContactBlock() {
  return (
    <p>
      <strong>HAFIZ NUTS</strong>
      <br />
      Rahim Yar Khan, Punjab, Pakistan
      <br />
      Phone/WhatsApp: <a href={`tel:${CONTACT_PHONE}`}>{CONTACT_PHONE}</a>
      <br />
      Email: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
    </p>
  );
}

/** Every range on sale with "100g - PKR 350" for each of its sizes. */
export async function ProductPriceLists() {
  const { products, lines } = await getCatalog();
  return lines.map((line) => {
    const sold = products.filter((product) => product.line === line.id);
    if (sold.length === 0) return null;
    return (
      <Fragment key={line.id}>
        <p>
          <strong>{line.name}</strong> is available in these sizes:
        </p>
        <ul>
          {sold.map((product) => (
            <li key={product.id}>
              {product.size} - {formatPkr(product.pricePkr)}
            </li>
          ))}
        </ul>
      </Fragment>
    );
  });
}

/** A built-in range's display name, e.g. "Pure Sidr (Beri) Honey". */
export function lineName(line: "mix" | "honey"): string {
  return PRODUCT_LINES[line].name;
}

export async function BundlePriceList() {
  const { bundles } = await getCatalog();
  return (
    <ul>
      {bundles.map((bundle) => (
        <li key={bundle.id}>
          {bundle.title} ({bundle.unitCount} × {bundle.unitSize}) - {formatPkr(bundle.pricePkr)}
        </li>
      ))}
    </ul>
  );
}

/** "Range name in 100g, 200g and 1kg sizes." for every range on sale. */
export async function ProductRange() {
  const { products, lines } = await getCatalog();
  return (
    <ul>
      {lines.map((line) => {
        const sizes = products.filter((product) => product.line === line.id).map((product) => product.size);
        if (sizes.length === 0) return null;
        const text =
          sizes.length === 1 ? sizes[0] : `${sizes.slice(0, -1).join(", ")} and ${sizes[sizes.length - 1]}`;
        return (
          <li key={line.id}>
            <strong>{line.name}</strong> in {text} sizes.
          </li>
        );
      })}
    </ul>
  );
}
