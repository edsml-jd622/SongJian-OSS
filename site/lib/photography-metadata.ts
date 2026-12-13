import type { Metadata } from 'next';
import type { PublicPhotography, PublicSeries } from './photography';
import { photoSource } from './photography-media';
import { siteOrigin } from './site-origin';
export function photographyMetadata(portfolio: PublicPhotography, series?: PublicSeries, photoId?: string): Metadata {
 const photographyOrigin = siteOrigin();
 const photos = series?.photos ?? portfolio.series.flatMap(item => item.photos);
 const photo = photos.find(item => item.id === photoId);
 const collection = series?.title ?? portfolio.title;
 const title = photo ? `${collection} · ${photo.title} · 松间摄影` : `${collection} · 摄影作品`;
 const description = (series?.intro || portfolio.intro || '松间的摄影作品与系列影像。').slice(0, 200);
 const path = series ? '/series/' + series.id : '/';
 const url = new URL(path, photographyOrigin);
 if (photo) url.searchParams.set('photo', photo.id);
 const cover = photo ?? series?.cover ?? portfolio.cover;
 const images = cover ? [{ url: new URL(photoSource(cover.url, 1280), photographyOrigin).href, alt: collection + ' · ' + cover.title }] : [];
 return { title, description, alternates: { canonical: url.href }, openGraph: { type: 'website', siteName: '松间摄影', title, description, url: url.href, images }, twitter: { card: images.length ? 'summary_large_image' : 'summary', title, description, images } };
}
