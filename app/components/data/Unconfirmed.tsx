import { CircleQuestionMark, Flag } from 'lucide-react';
import { MoreInfo } from '~/components/ui/MoreInfo';
import { absoluteUrl, newIssueUrl } from '~/lib/site';
import type { Unconfirmed } from '~/lib/types';

/**
 * Values that only a test on a real part can settle
 * (common.json#/definitions/unconfirmed): the documents disagree, and the
 * field holds the likelier one. The entry page opens with a notice asking
 * owners to test it and tags the value; table and compare cells get a question
 * mark that opens the same two sentences.
 */

/** The tag after the value on an entry page; the notice above says why */
export function UnconfirmedTag() {
  return <span className="spec-tag spec-tag--unconfirmed">Not confirmed</span>;
}

/** The question mark after a table or compare cell */
export function UnconfirmedMark({ doubt, label }: { doubt: Unconfirmed; label: string }) {
  return (
    <MoreInfo
      label={<CircleQuestionMark size={12} aria-hidden="true" />}
      ariaLabel={`${label} not confirmed`}
      className="more-info--unconfirmed"
    >
      <p className="more-info-text">
        <strong>Not confirmed.</strong> {doubt.reason}
      </p>
      <p className="more-info-text">
        <strong>Have one?</strong> {doubt.test}
      </p>
    </MoreInfo>
  );
}

/** The notice above an entry's cards, one for each value in doubt */
export function UnconfirmedNotice({
  doubt,
  label,
  name,
  path,
}: {
  doubt: Unconfirmed;
  /** The field's name ("Color order") */
  label: string;
  /** The entry's name */
  name: string;
  /** Site path of the entry page */
  path: string;
}) {
  return (
    <aside className="entry-unconfirmed" aria-label={`${label} not confirmed`}>
      <CircleQuestionMark size={18} aria-hidden="true" />
      <div>
        <p>
          <strong>{label} not confirmed.</strong> {doubt.reason}
        </p>
        <p>
          <strong>Have one?</strong> {doubt.test}
        </p>
        <a
          className="btn btn--outline btn--sm"
          href={newIssueUrl({
            template: '1-correction.yml',
            title: `Test result: ${name}, ${label.toLowerCase()}`,
            entry: absoluteUrl(path),
          })}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Flag size={14} aria-hidden="true" />
          Report your result
        </a>
      </div>
    </aside>
  );
}
