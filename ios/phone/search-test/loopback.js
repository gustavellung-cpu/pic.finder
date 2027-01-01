;(()=>{
  if(location.origin!=='http://127.0.0.1:39181')return;
  const post=window.fetch.bind(window);
  let prev='',pending=false;
  setInterval(async()=>{
    const r=window.picFinderTest;
    if(!r||prev===r.phase||pending)return;
    pending=true;
    const phase=r.phase;
    try{
      const response=await post('/test-observer',{method:'POST',body:JSON.stringify(r)});
      if(response.ok)prev=phase;
    }finally{pending=false}
  },250);
})();
