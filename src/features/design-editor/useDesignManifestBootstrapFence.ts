import {useCallback,useEffect,useRef} from 'react';
type Scope={scope:number;environment:string;securityIdentity:string|null};
// Production provider bootstrap admission. A new bootstrap or route/actor
// replacement invalidates an older async receipt even if JWT actor is unchanged.
export function useDesignManifestBootstrapFence(designId:string|null,actorId:string|null){
 const subject=useRef({designId,actorId});subject.current={designId,actorId};
 const generation=useRef(0),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;generation.current++;};},[]);
 return useCallback((captured:Scope,readScope:()=>Scope)=>{
  const expected=subject.current,receipt=++generation.current;
  return ()=>{
   const current=readScope();
   return alive.current&&generation.current===receipt&&subject.current.designId===expected.designId&&subject.current.actorId===expected.actorId&&
    current.scope===captured.scope&&current.environment===captured.environment&&current.securityIdentity===captured.securityIdentity;
  };
 },[]);
}
