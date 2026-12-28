// Keep native progress semantics while the visible fill moves on the compositor.
export function PhotoProgress({label,value,max}:{label:string;value:number;max:number}){
  const fraction=Math.min(1,Math.max(0,value/Math.max(1,max)));
  return <span className="pf-track">
    <progress className="pf-progress" aria-label={label} max={max} value={value}/>
    <i aria-hidden="true" style={{transform:'scaleX('+fraction+')'}}/>
  </span>;
}
