import {
  placeholderMetadata,
  placeholderStaticParams,
  type PlaceholderRouteProps,
} from '@/components/dashboard/placeholder-route';
import { OverviewRoute } from '@/components/overview/overview-route';

export const generateStaticParams = placeholderStaticParams;

export function generateMetadata(props: PlaceholderRouteProps) {
  return placeholderMetadata('overview', props);
}

export default function Page(props: PlaceholderRouteProps) {
  return <OverviewRoute {...props} />;
}
