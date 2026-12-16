// Navigation order of the published Lab exercises. No campaign mutation.
export const LAB_CHALLENGE_ORDER=Object.freeze(['p02','f02','f03','f04','f05','f06','cp01','cp02','cp03','cp04','cp05','cp06','cp07','cp08']);
export function nextLabConfig(config){
 if(config?.model!=='cube')return null;
 const i=LAB_CHALLENGE_ORDER.indexOf(config.generator);
 if(i<0||i===LAB_CHALLENGE_ORDER.length-1)return null;
 return {...config,generator:LAB_CHALLENGE_ORDER[i+1]};
}
