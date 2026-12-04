'use client';

import { motion } from 'framer-motion';

export function Title({ text }: { text: string }) {
  return (
    <motion.h1
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="text-3xl font-semibold"
    >
      {text}
    </motion.h1>
  );
}
