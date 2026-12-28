import React, { useState, useEffect } from 'react';
import {X} from 'lucide-react';
import './paywall.css';
import {
  FREE_SEARCH_LIMIT,
  PRO_PLAN_PRICE_SEK,
  PaymentMethod,
  SubscriptionState,
  getRemainingFreeSearches,
} from '../services/subscription';
import type { PayoutAccountSummary } from '../services/payments';

interface Props {
  isOpen: boolean;
  waiting?:boolean;
  onCheck?:()=>Promise<void>;
  theme: 'light' | 'dark';
  subscription: SubscriptionState;
  payoutStatus?: PayoutAccountSummary | null;
  blockedQuery?: string | null;
  onActivatePro: (options: { email?: string; paymentMethod: PaymentMethod }) => Promise<void> | void;
  onResetQuota?: () => void;
  onSimulateNextDay?: () => void;
  onTestPro?: () => void;
  onClose: () => void;
}

export const PaywallModal: React.FC<Props> = ({
  isOpen,waiting,onCheck,
  theme,
  subscription,
  payoutStatus,
  blockedQuery,
  onActivatePro,
  onResetQuota,
  onSimulateNextDay,
  onTestPro,
  onClose,
}) => {
  const dialog=React.useRef<HTMLDialogElement>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    if(isOpen){setError('');dialog.current?.showModal()}
    else dialog.current?.close();
  },[isOpen]);
  const ready=payoutStatus?.checkoutReady===true;
  const remaining=getRemainingFreeSearches(subscription);
  return <dialog ref={dialog} onCancel={onClose} aria-labelledby="plan-title" data-theme={theme}
    className={'pf-plan m-auto w-[min(92vw,410px)] rounded-[30px] p-7 shadow-2xl backdrop:bg-black/65 backdrop:backdrop-blur-md '+(theme==='dark'?'bg-[#18182e] text-white':'bg-white text-slate-950')}>
    <button aria-label="Stäng" onClick={onClose} className="float-right rounded-full p-2 bg-violet-400/15 cursor-pointer"><X size={20}/></button>
    <img alt="" src="./stars.svg" width="50"/>
    <h2 id="plan-title" className="text-3xl tracking-tight font-bold mt-5">PicFinder Pro</h2>
    <p className="mt-2">{subscription.isPro?'Pro är aktivt på den här enheten.':'Sök bland dina bilder utan daglig sökgräns.'}</p>
    <div className="pf-plan-summary my-6 rounded-2xl bg-violet-400/10 p-4 text-sm">
      <strong>Gratis</strong><p>Lokal sökning och {FREE_SEARCH_LIMIT} AI-sökningar per dag.</p>
      {!subscription.isPro&&<p>{remaining} kvar i dag.</p>}
      <hr className="my-4 opacity-20"/>
      <strong>Pro <span>{PRO_PLAN_PRICE_SEK} kr/mån</span></strong><p>Obegränsade AI-sökningar och följdfrågor om bilderna.</p>
    </div>
    {!subscription.isPro&&<p role="status" className="text-sm mb-4">{waiting?'Slutför köpet i Stripe-fliken och växla sedan tillbaka hit. Vi kontrollerar betalningen automatiskt. Har du redan betalat ska du inte betala igen.':!payoutStatus?'Kontrollerar kassan…':ready?'Förnyas månadsvis. Välj kort eller Google Pay om det visas i Stripe Checkout.':'Kassan är tillfälligt stängd. Du kan fortsätta söka lokalt.'}</p>}
    {error&&<p role="alert" className="mb-3 text-sm">{error}</p>}
    <button disabled={busy} className="w-full cursor-pointer rounded-2xl bg-violet-600 hover:bg-violet-500 active:scale-95 transition text-white p-3 font-semibold disabled:opacity-60"
      onClick={async()=>{
        if(subscription.isPro||(!ready&&!waiting))return onClose();
        setBusy(true);setError('');
        try{if(waiting)await onCheck?.();else await onActivatePro({paymentMethod:'card'})}
        catch(e){setError(e instanceof Error&&e.message==='POPUP'?'Tillåt en ny flik för Stripe och försök igen.':'Kassan kunde inte öppnas. Kontrollera din Pro-status innan du försöker igen.')}
        finally{setBusy(false)}
      }}>{waiting?'Kontrollera betalningen':busy?'Öppnar Stripe…':subscription.isPro||!ready?'Tillbaka till biblioteket':'Fortsätt till Stripe'}</button>
  </dialog>
};
