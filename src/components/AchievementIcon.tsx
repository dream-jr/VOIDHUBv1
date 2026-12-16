import React from 'react';
import {
  Award,
  Code2,
  Crown,
  Flame,
  Heart,
  Lock,
  MessageCircle,
  Rocket,
  Share2,
  Shield,
  Sparkles,
  Trophy,
  UserCheck,
  Zap,
} from 'lucide-react';

interface AchievementIconProps {
  icon: string;
  unlocked?: boolean;
  className?: string;
}

export const AchievementIcon: React.FC<AchievementIconProps> = ({
  icon,
  unlocked = true,
  className = 'h-6 w-6',
}) => {
  if (!unlocked) {
    return <Lock className={className} />;
  }

  switch (icon) {
    case 'trophy':
      return <Trophy className={className} />;
    case 'user-check':
      return <UserCheck className={className} />;
    case 'code':
      return <Code2 className={className} />;
    case 'rocket':
      return <Rocket className={className} />;
    case 'crown':
      return <Crown className={className} />;
    case 'heart':
      return <Heart className={className} />;
    case 'message-circle':
      return <MessageCircle className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'share-2':
      return <Share2 className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'shield':
      return <Shield className={className} />;
    default:
      return <Award className={className} />;
  }
};
