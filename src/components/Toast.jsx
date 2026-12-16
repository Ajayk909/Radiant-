import { AnimatePresence, motion } from 'framer-motion';
import { WarningCircle } from '@phosphor-icons/react';
import Lottie from './Lottie.jsx';
export default function Toast({ t }) {
  return (
    <div aria-live="polite"><AnimatePresence>{t && (
      <motion.div key={t.id} className={`toast glass ${t.kind}`} initial={{ opacity: 0, y: -24, x: '-50%', scaleX: 0.6 }} animate={{ opacity: 1, y: 0, x: '-50%', scaleX: 1 }} exit={{ opacity: 0, y: -16, x: '-50%' }} transition={{ type: 'spring', stiffness: 320, damping: 26 }}>
        {t.kind === 'ok' ? <Lottie name="success" size={34} loop={false} /> : <WarningCircle size={22} weight="fill" />}<span>{t.msg}</span>
      </motion.div>)}</AnimatePresence></div>
  );
}
