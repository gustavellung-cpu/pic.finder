import React, { useState, useEffect } from 'react';
import { Sun, Moon, Check, Sparkles } from 'lucide-react';

interface Props {
  isOpen: boolean;
  currentTheme: 'light' | 'dark';
  onSelectTheme: (theme: 'light' | 'dark') => void;
  onClose: () => void;
}

export const IosAppearanceModal: React.FC<Props> = ({
  isOpen,
  currentTheme,
  onSelectTheme,
  onClose,
}) => {
  const [selected, setSelected] = useState<'light' | 'dark'>(currentTheme);

  useEffect(() => {
    if (isOpen) {
      setSelected(currentTheme);
    }
  }, [isOpen, currentTheme]);

  if (!isOpen) return null;

  const handleConfirm = () => {
    onSelectTheme(selected);
    onClose();
  };

  const previewLight = selected === 'light';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xl animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="appearance-modal-title"
    >
      <div
        className={`w-full max-w-md rounded-[34px] p-6 flex flex-col items-center text-center relative overflow-hidden transition-colors duration-300 ${
          previewLight
            ? 'liquid-glass-light text-slate-900'
            : 'liquid-glass-dark text-white'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Ambient Refractive Glow */}
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 ai-intelligence-gradient opacity-20 rounded-full blur-3xl pointer-events-none" />

        {/* App Theme Glass Icon */}
        <div className="relative p-[1.5px] rounded-2xl ai-intelligence-gradient shadow-xl shadow-indigo-500/25 mb-4">
          <div className="w-13 h-13 rounded-[14px] bg-slate-950/85 backdrop-blur-xl text-white flex items-center justify-center">
            <Sparkles className="w-6 h-6 text-sky-300" />
          </div>
        </div>

        <h2
          id="appearance-modal-title"
          className={`text-2xl font-bold tracking-tight ${
            previewLight ? 'text-slate-900' : 'text-white'
          }`}
        >
          Välj ditt utseende
        </h2>
        <p
          className={`text-xs sm:text-sm mt-2 max-w-xs leading-relaxed ${
            previewLight ? 'text-slate-600' : 'text-slate-300'
          }`}
        >
          Välj ett ljust eller mörkt tema för PicFinder på Android.
        </p>

        {/* Side-by-Side Light and Dark Android Previews */}
        <div className="grid grid-cols-2 gap-4 w-full mt-6 mb-6">
          {/* Light Mode Option */}
          <button
            type="button"
            onClick={() => setSelected('light')}
            className={`group cursor-pointer rounded-3xl p-3 flex flex-col items-center transition-all ${
              selected === 'light'
                ? 'bg-white/85 ring-2 ring-blue-500 shadow-lg scale-[1.02] text-slate-900'
                : previewLight
                ? 'bg-white/40 hover:bg-white/65 border border-white/60 text-slate-800'
                : 'bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200'
            }`}
          >
            {/* Miniature Light Android Screen Mockup */}
            <div className="w-28 h-40 bg-gradient-to-b from-[#EDF2FB] to-[#F7F9FC] rounded-2xl border border-slate-300/80 shadow-sm flex flex-col overflow-hidden relative p-1.5 pointer-events-none">
              <div className="flex justify-between items-center text-[7px] text-slate-800 font-bold px-1 mb-1">
                <span>09:41</span>
                <span className="w-1.5 h-1.5 rounded-full bg-slate-900" />
                <span>5G</span>
              </div>
              <div className="text-[9px] font-bold text-slate-900 text-left px-1">Bibliotek</div>
              <div className="w-full h-8 rounded-lg bg-gradient-to-r from-sky-400 via-indigo-400 to-rose-400 mt-1 mb-1 p-1 flex items-end shadow-xs">
                <span className="text-[6px] font-bold text-white drop-shadow">Minnen</span>
              </div>
              <div className="grid grid-cols-3 gap-0.5 flex-1">
                <div className="bg-slate-200/90 rounded-xs" />
                <div className="bg-slate-300/80 rounded-xs" />
                <div className="bg-slate-200/90 rounded-xs" />
                <div className="bg-slate-300/80 rounded-xs" />
                <div className="bg-slate-200/90 rounded-xs" />
                <div className="bg-slate-300/80 rounded-xs" />
              </div>
              {/* Floating Mini Glass TabBar */}
              <div className="h-3.5 mx-1 mb-0.5 rounded-full bg-white/80 border border-white shadow-xs flex items-center justify-around">
                <div className="w-2 h-2 rounded-full bg-blue-500" />
                <div className="w-2 h-2 rounded-full bg-slate-400" />
                <div className="w-2 h-2 rounded-full bg-slate-400" />
              </div>
            </div>

            <div className="flex items-center gap-1.5 mt-3">
              <Sun className="w-4 h-4 text-amber-500" />
              <span className="text-xs font-semibold">Ljust tema</span>
            </div>

            <div className="mt-2">
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center transition-all ${
                  selected === 'light'
                    ? 'bg-blue-500 text-white shadow-sm'
                    : previewLight
                    ? 'border-2 border-slate-300'
                    : 'border-2 border-slate-600'
                }`}
              >
                {selected === 'light' && <Check className="w-3 h-3 stroke-[3]" />}
              </div>
            </div>
          </button>

          {/* Dark Mode Option */}
          <button
            type="button"
            onClick={() => setSelected('dark')}
            className={`group cursor-pointer rounded-3xl p-3 flex flex-col items-center transition-all ${
              selected === 'dark'
                ? 'bg-slate-900/90 ring-2 ring-blue-500 shadow-lg scale-[1.02] text-white'
                : previewLight
                ? 'bg-white/40 hover:bg-white/65 border border-white/60 text-slate-800'
                : 'bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200'
            }`}
          >
            {/* Miniature Dark Android Screen Mockup */}
            <div className="w-28 h-40 bg-gradient-to-b from-[#070B14] to-[#0D1322] rounded-2xl border border-white/15 shadow-sm flex flex-col overflow-hidden relative p-1.5 pointer-events-none">
              <div className="flex justify-between items-center text-[7px] text-white font-bold px-1 mb-1">
                <span>09:41</span>
                <span className="w-1.5 h-1.5 rounded-full bg-black ring-1 ring-white/25" />
                <span>5G</span>
              </div>
              <div className="text-[9px] font-bold text-white text-left px-1">Bibliotek</div>
              <div className="w-full h-8 rounded-lg bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-600 mt-1 mb-1 p-1 flex items-end shadow-xs">
                <span className="text-[6px] font-bold text-white drop-shadow">Minnen</span>
              </div>
              <div className="grid grid-cols-3 gap-0.5 flex-1">
                <div className="bg-white/10 rounded-xs" />
                <div className="bg-white/15 rounded-xs" />
                <div className="bg-white/10 rounded-xs" />
                <div className="bg-white/15 rounded-xs" />
                <div className="bg-white/10 rounded-xs" />
                <div className="bg-white/15 rounded-xs" />
              </div>
              {/* Floating Mini Glass TabBar */}
              <div className="h-3.5 mx-1 mb-0.5 rounded-full bg-white/15 border border-white/20 flex items-center justify-around">
                <div className="w-2 h-2 rounded-full bg-sky-400" />
                <div className="w-2 h-2 rounded-full bg-slate-500" />
                <div className="w-2 h-2 rounded-full bg-slate-500" />
              </div>
            </div>

            <div className="flex items-center gap-1.5 mt-3">
              <Moon className="w-4 h-4 text-indigo-400" />
              <span className="text-xs font-semibold">Mörkt tema</span>
            </div>

            <div className="mt-2">
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center transition-all ${
                  selected === 'dark'
                    ? 'bg-blue-500 text-white shadow-sm'
                    : previewLight
                    ? 'border-2 border-slate-300'
                    : 'border-2 border-slate-600'
                }`}
              >
                {selected === 'dark' && <Check className="w-3 h-3 stroke-[3]" />}
              </div>
            </div>
          </button>
        </div>

        {/* Action Button */}
        <button
          type="button"
          onClick={handleConfirm}
          className="w-full py-3.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 active:scale-[0.98] transition-all text-white font-semibold rounded-2xl text-sm shadow-xl shadow-blue-600/25 ring-1 ring-white/20"
        >
          Fortsätt
        </button>

        <p
          className={`text-[11px] mt-3 ${
            previewLight ? 'text-slate-500' : 'text-slate-400'
          }`}
        >
          Du kan växla tema när som helst i toppmenyn eller under Verktyg.
        </p>
      </div>
    </div>
  );
};
