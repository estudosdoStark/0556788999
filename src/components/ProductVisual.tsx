import { useEffect, useState } from 'react';
import { CupSoda, Flame, Layers, UtensilsCrossed } from 'lucide-react';

interface ProductVisualProps {
  imageUrl?: string;
  alt: string;
  categorySlug?: string;
  title: string;
  lazy?: boolean;
  className?: string;
}

export function ProductVisual({
  imageUrl,
  alt,
  categorySlug = '',
  title,
  lazy = true,
  className = '',
}: ProductVisualProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [imageUrl]);

  const showImage = Boolean(imageUrl && imageUrl.trim().length > 0 && !hasError);

  if (showImage) {
    return (
      <img
        src={imageUrl}
        alt={alt}
        loading={lazy ? 'lazy' : 'eager'}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setHasError(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  const isDrink = categorySlug.includes('bebida');
  const isCombo = categorySlug.includes('combo');

  return (
    <div
      className={`w-full h-full flex flex-col items-center justify-center p-6 text-center select-none ${
        isDrink
          ? 'bg-[#EFE7DA] text-[#2F2823]'
          : isCombo
            ? 'bg-[#231D1A] text-[#FAF6F0]'
            : 'bg-[#F3ECE1] text-[#1A1614]'
      } ${className}`}
      role="img"
      aria-label={alt}
    >
      <div
        className={`w-12 h-12 rounded-full flex items-center justify-center mb-3 border ${
          isCombo
            ? 'border-[#FAF6F0]/20 bg-[#FAF6F0]/10 text-[#E6645B]'
            : 'border-[#D9CEBE] bg-[#FAF6F0] text-[#C83228]'
        }`}
      >
        {isDrink ? (
          <CupSoda className="w-5 h-5" aria-hidden="true" />
        ) : isCombo ? (
          <Layers className="w-5 h-5" aria-hidden="true" />
        ) : (
          <Flame className="w-5 h-5" aria-hidden="true" />
        )}
      </div>
      <span className="font-display text-sm font-bold tracking-tight line-clamp-2 max-w-[18ch]">
        {title}
      </span>
      <span
        className={`mt-1 text-xs inline-flex items-center gap-1 ${
          isCombo ? 'text-[#FAF6F0]/70' : 'text-[#655B54]'
        }`}
      >
        <UtensilsCrossed className="w-3 h-3" aria-hidden="true" />
        <span>{isDrink ? 'Gelada na hora' : isCombo ? 'Seleção da casa' : 'Forno artesanal'}</span>
      </span>
    </div>
  );
}
