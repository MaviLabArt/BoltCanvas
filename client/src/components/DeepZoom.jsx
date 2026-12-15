import React, {useEffect, useRef, useState} from "react";
import OpenSeadragon from "openseadragon";

export default function DeepZoom({source, path, close, title, tx}) {
  const dialog = useRef(null);
  const screen = useRef(null);
  const stage = useRef(null);
  const instance = useRef(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    const modal=dialog.current;
    modal.showModal();
    const viewer=OpenSeadragon({
      element:stage.current, showNavigationControl:false, showNavigator:false,
      animationTime:matchMedia("(prefers-reduced-motion: reduce)").matches?0.01:0.35,
      gestureSettingsTouch:{pinchToZoom:true,dblClickToZoom:true,clickToZoom:false},
      maxZoomPixelRatio:2, visibilityRatio:0.6, imageLoaderLimit:4,
      tileSources:{
        width:source.width,height:source.height,tileSize:512,tileOverlap:1,
        minLevel:0,maxLevel:source.maxLevel,
        getTileUrl:(level,x,y)=>[path,source.id,level,x,y].join("/")
      }
    });
    viewer.addHandler("tile-load-failed",()=>setError(true));
    instance.current=viewer;
    return ()=>{viewer.destroy();modal.close();};
  },[source,path]);
  const zoom=factor=>{
    const viewport=instance.current?.viewport;
    if(viewport){viewport.zoomBy(factor);viewport.applyConstraints();}
  };
  return <dialog ref={dialog} aria-label={title} onCancel={close}
    style={{position:"fixed",inset:0,maxWidth:"none",maxHeight:"none",width:"100%",height:"100%",margin:0,background:"#101110",color:"#f5f0e6"}}>
    <div ref={screen} style={{position:"absolute",inset:0,background:"#101110"}}>
    <div ref={stage} style={{position:"absolute",inset:"0 0 64px",touchAction:"none"}}/>
    <div style={{position:"absolute",bottom:10,width:"100%",display:"flex",justifyContent:"center",gap:6}}>
      {[[tx("Zoom out","Riduci"),"−",()=>zoom(0.6)],[tx("Fit","Adatta"),"⤢",()=>instance.current?.viewport?.goHome()],
        [tx("Zoom in","Ingrandisci"),"+",()=>zoom(1.65)],
        [tx("Fullscreen","Schermo intero"),"⛶",()=>document.fullscreenElement?document.exitFullscreen():screen.current.requestFullscreen?.().catch(()=>{})],
        [tx("Close","Chiudi"),"×",close]].map(([label,glyph,action])=>
          <button key={label} type="button" aria-label={label} title={label} onClick={action}
            style={{width:46,height:46,fontSize:24,background:"#292b2a"}}>{glyph}</button>)}
    </div>
    {error && <p role="alert" style={{position:"absolute",top:10,left:10}}>{tx("Incomplete image. Reopen to retry.","Immagine incompleta. Riapri per riprovare.")}</p>}
    </div>
  </dialog>;
}
