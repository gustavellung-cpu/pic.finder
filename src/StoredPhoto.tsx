import {useEffect, useRef, useState, type ImgHTMLAttributes} from 'react';
import {isStored, storedBlob} from './services/photoStore';

type Props = ImgHTMLAttributes<HTMLImageElement> & {src: string};

export function StoredPhoto({src, ...props}: Props) {
  return isStored(src) ? <LocalPhoto key={src} src={src} {...props}/> : <img src={src} {...props}/>;
}

function LocalPhoto({src, ...props}: Props) {
  const ref = useRef<HTMLImageElement>(null);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let current: string | undefined;
    let version = 0;
    function show(visible: boolean) {
      const expected = ++version;
      if (current) { URL.revokeObjectURL(current); current = undefined; }
      if (!visible) { setUrl(undefined); return; }
      storedBlob(src).then(blob => {
        if (version === expected) { current = URL.createObjectURL(blob); setUrl(current); }
      }).catch(() => { if (version === expected) setUrl('./empty.svg'); });
    }
    const observer = props.loading === 'lazy' && typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(([entry]) => show(entry.isIntersecting), {rootMargin: '520px'}) : null;
    if (observer) observer.observe(ref.current!);
    else show(true);
    return () => {
      version++;
      observer?.disconnect();
      if (current) URL.revokeObjectURL(current);
    };
  }, [src, props.loading]);
  return <img ref={ref} src={url} {...props}/>;
}
