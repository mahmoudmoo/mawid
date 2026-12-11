import {
  placeholderMetadata,
  placeholderStaticParams,
  type PlaceholderRouteProps,
} from '@/components/dashboard/placeholder-route';
import { DoctorsRoute } from '@/components/doctors/doctors-route';

export const generateStaticParams = placeholderStaticParams;

export function generateMetadata(props: PlaceholderRouteProps) {
  return placeholderMetadata('doctors', props);
}

export default function Page(props: PlaceholderRouteProps) {
  return <DoctorsRoute {...props} />;
}
