import {
  PlaceholderRoute,
  placeholderMetadata,
  placeholderStaticParams,
  type PlaceholderRouteProps,
} from '@/components/dashboard/placeholder-route';

export const generateStaticParams = placeholderStaticParams;

export function generateMetadata(props: PlaceholderRouteProps) {
  return placeholderMetadata('overview', props);
}

export default function Page(props: PlaceholderRouteProps) {
  return <PlaceholderRoute route="overview" {...props} />;
}
