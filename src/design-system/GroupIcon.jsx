import { categoryLook } from '../lib/categoryLook';
import Icon from './Icon';
import './groups.css';

// A group of spending's icon on its colour, the same on every screen
// (lib/categoryLook.js).
export default function GroupIcon({ name, icon }) {
  const look = categoryLook(name);
  return (
    <span className="gr-ic" data-colour={look.colour} style={{ background: `var(--${look.colour})` }}>
      <Icon name={icon ?? look.icon} />
    </span>
  );
}
