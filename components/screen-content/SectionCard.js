import { Box, Flex, Heading } from '@chakra-ui/react';
import { GlassCard } from '../theme/ModernTheme';

/** Glass card with the gradient top line used by the admin pages (see pages/cubicles). */
export default function SectionCard({ icon, title, accent, actions, children, ...props }) {
  return (
    <GlassCard p={{ base: 4, md: 5 }} position="relative" overflow="hidden" minW={0} {...props}>
      <Box position="absolute" top={0} left={0} right={0} height="3px" background={accent} />
      <Flex align="center" justify="space-between" gap={3} mb={4} wrap="wrap">
        <Heading as="h2" size="md" color="secondary.800" display="flex" alignItems="center" gap={2}>
          {icon && <Box as={icon} color="primary.500" aria-hidden="true" />}
          {title}
        </Heading>
        {actions}
      </Flex>
      {children}
    </GlassCard>
  );
}
