import { notFound } from 'next/navigation';
import { readPublicPhotography } from '@/lib/photography-server';
import PhotographyShell from '@/components/photography-shell';
import PhotographyHero from '@/components/photography-hero';
import { PhotographyGrid } from '@/app/gallery';
import { photographyMetadata } from '@/lib/photography-metadata';
export const dynamic='force-dynamic';
export async function generateMetadata({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{photo?:string}>}) {
 const [{id}, query, {portfolio}] = await Promise.all([params, searchParams, readPublicPhotography()]);
 const series = portfolio.series.find(item => item.id === id);
 if (!series) return { title: '系列作品 · 松间摄影', robots: { index: false, follow: false } };
 return photographyMetadata(portfolio, series, query.photo);
}
export default async function Page({params}:{params:Promise<{id:string}>}){
 const {id}=await params,{portfolio}=await readPublicPhotography(),series=portfolio.series.find(x=>x.id===id);if(!series)notFound();
 return <PhotographyShell series><main id="photography-main"><PhotographyHero title={series.title} subtitle={series.subtitle} intro={series.intro} cover={series.cover} video={series.video} target="series-photos" series/><section id="series-photos" className="cinema-section"><PhotographyGrid photos={series.photos}/></section></main></PhotographyShell>;
}
