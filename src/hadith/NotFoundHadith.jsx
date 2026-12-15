import { Link } from 'react-router-dom';
import { Badge8, Icon } from '../components/ornaments/Ornaments';
import { useTr } from '../l10n';
import s from './Hadith.module.css';

export default function NotFoundHadith() {
  const tr = useTr();
  return (
    <div className={`nq-wrap ${s.wrap} ${s.narrow}`}>
      <div className={`nq-card ${s.empty}`}>
        <Badge8 icon="search" size={56} />
        <p>{tr('لم نجد هذا الحديث أو الكتاب.')}</p>
        <Link className="nq-btn ghost sm" to="/hadith"><Icon name="scroll" />{tr('كتب الحديث')}</Link>
      </div>
    </div>
  );
}
