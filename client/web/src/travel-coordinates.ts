export function sampleTrack<T>(points:readonly T[],maximum=1_200):readonly T[]{
  if(points.length<=maximum)return points;
  const step=(points.length-1)/(maximum-1);
  return Array.from({length:maximum},(_,index)=>points[Math.min(points.length-1,Math.round(index*step))]!);
}
