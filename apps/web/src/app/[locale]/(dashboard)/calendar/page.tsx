import { CalendarRoute } from '@/components/calendar/calendar-route';
import {
  placeholderMetadata,
  placeholderStaticParams,
  type PlaceholderRouteProps,
} from '@/components/dashboard/placeholder-route';

export const generateStaticParams = placeholderStaticParams;

export function generateMetadata(props: PlaceholderRouteProps) {
  return placeholderMetadata('calendar', props);
}

export default function Page(props: PlaceholderRouteProps) {
  return <CalendarRoute {...props} />;
}
