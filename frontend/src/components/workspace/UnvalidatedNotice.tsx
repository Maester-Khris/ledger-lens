import { Link } from 'react-router';
import type { UnvalidatedDto } from '../../api';

interface UnvalidatedNoticeProps {
  notice: UnvalidatedDto;
}

export function UnvalidatedNotice({ notice }: UnvalidatedNoticeProps) {
  return (
    <div className="notice-banner ws-notice" role="note">
      <p className="notice-banner-body">
        <strong className="ws-strong">Not confirmed, awaiting review</strong> in {notice.title}:{' '}
        {notice.fields.map((f) => f.label).join(', ')}.{' '}
        <Link className="text-link" to="/review">Open the sign-off queue →</Link>
      </p>
    </div>
  );
}
