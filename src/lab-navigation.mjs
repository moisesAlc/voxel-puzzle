// Navigation order of the published Lab exercises. No campaign mutation.
export const LAB_CHALLENGE_ORDER=Object.freeze(['n1','n2','n3','n4','p02']);
export function nextLabConfig(config){
 if(config?.model!=='cube')return null;
 const i=LAB_CHALLENGE_ORDER.indexOf(config.generator);
 if(i<0||i===LAB_CHALLENGE_ORDER.length-1)return null;
 return {...config,generator:LAB_CHALLENGE_ORDER[i+1]};
}
